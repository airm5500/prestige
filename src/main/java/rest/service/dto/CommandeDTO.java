package rest.service.dto;

import dal.TGrossiste;
import dal.TOrder;
import dal.TUser;
import org.json.JSONPropertyName;
import util.DateCommonUtils;

/**
 * @author koben
 */
public class CommandeDTO {

    private int montantAchat;
    private int montantVente;
    private int nbreLigne;
    private int totalQty;

    private String strRefOrder;
    private String lgORDERID;
    private String userFullName;
    private String libelleGrossiste;
    private String telephone;
    private String mobile;
    private String urlPharma;
    private String urlExtranet;
    private String strSTATUT;
    private String dtUPDATED;
    private String dtCREATED;
    private String lgGROSSISTEID;
    private String details = " ";
    private StatutTraitement statutTraitement;
    /* Retours du 08/10 : statut du dernier envoi PharmaML (code, date, detail pour l'info-bulle) */
    private String envoiPharmaMl = "";
    private String envoiPharmaMlDate = "";
    private String envoiPharmaMlDetail = "";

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

    /* Retours du 08/10 (10) : avancement de la commande chez le grossiste (dernier suivi recu) */
    private String avancement = "", avancementLibelle = "", livraisonPrevue = "", avancementDate = "";
    private int avancementAnnulees;

    @JSONPropertyName("str_AVANCEMENT")
    public String getAvancement() {
        return avancement;
    }

    @JSONPropertyName("str_AVANCEMENT_LIBELLE")
    public String getAvancementLibelle() {
        return avancementLibelle;
    }

    @JSONPropertyName("dt_LIVRAISON_PREVUE")
    public String getLivraisonPrevue() {
        return livraisonPrevue;
    }

    @JSONPropertyName("dt_AVANCEMENT")
    public String getAvancementDate() {
        return avancementDate;
    }

    @JSONPropertyName("int_AVANCEMENT_ANNULEES")
    public int getAvancementAnnulees() {
        return avancementAnnulees;
    }

    public void setAvancement(String etat, String libelle, String livraison, int annulees, String date) {
        this.avancement = etat == null ? "" : etat;
        this.avancementLibelle = libelle == null ? "" : libelle;
        this.livraisonPrevue = livraison == null ? "" : livraison;
        this.avancementAnnulees = annulees;
        this.avancementDate = date == null ? "" : date;
    }

    /* Retours du 08/10 (7) : equivalents proposes en attente de decision (pastille de la liste) */
    private int propositionsADecider;

    @JSONPropertyName("int_PROPOSITIONS")
    public int getPropositionsADecider() {
        return propositionsADecider;
    }

    public void setPropositionsADecider(int n) {
        this.propositionsADecider = n;
    }

    public CommandeDTO setEnvoiPharmaMl(String code, String date, String detail) {
        this.envoiPharmaMl = code == null ? "" : code;
        this.envoiPharmaMlDate = date == null ? "" : date;
        this.envoiPharmaMlDetail = detail == null ? "" : detail;
        return this;
    }

    /*
     * Faute d'annotation, ce champ sortait sous le nom « lgGROSSISTEID », alors que le modele de l'ecran
     * (app/model/Order.js) declare « lg_GROSSISTE_ID » comme tous les autres champs de cette reponse. L'identifiant du
     * repartiteur n'arrivait donc jamais a l'ecran de saisie de commande, qui se rabattait sur le LIBELLE - et
     * renvoyait ensuite ce libelle la ou le serveur attend un identifiant. L'ancien nom n'etait lu nulle part, ni en
     * JavaScript ni dans les JSP.
     */
    @JSONPropertyName("lg_GROSSISTE_ID")
    public String getLgGROSSISTEID() {
        return lgGROSSISTEID;
    }

    public CommandeDTO setLgGROSSISTEID(String lgGROSSISTEID) {
        this.lgGROSSISTEID = lgGROSSISTEID;
        return this;
    }

    @JSONPropertyName("PRIX_ACHAT_TOTAL")
    public int getMontantAchat() {
        return montantAchat;
    }

    public CommandeDTO setMontantAchat(int montantAchat) {
        this.montantAchat = montantAchat;
        return this;
    }

    @JSONPropertyName("PRIX_VENTE_TOTAL")
    public int getMontantVente() {
        return montantVente;
    }

    public CommandeDTO setMontantVente(int montantVente) {
        this.montantVente = montantVente;
        return this;
    }

    /* Demande du 01/12 : numero de BL lu dans le fichier importe (DPCI, UBIPHARM) ; vide sinon */
    private String numeroBl;

    @JSONPropertyName("str_REF_BL_IMPORT")
    public String getNumeroBl() {
        return numeroBl == null ? "" : numeroBl;
    }

    public CommandeDTO setNumeroBl(String numeroBl) {
        this.numeroBl = numeroBl;
        return this;
    }

    @JSONPropertyName("str_REF_ORDER")
    public String getStrRefOrder() {
        return strRefOrder;
    }

    public CommandeDTO setStrRefOrder(String strRefOrder) {
        this.strRefOrder = strRefOrder;
        return this;
    }

    @JSONPropertyName("lg_ORDER_ID")
    public String getLgORDERID() {
        return lgORDERID;
    }

    public CommandeDTO setLgORDERID(String lgORDERID) {
        this.lgORDERID = lgORDERID;
        return this;
    }

    @JSONPropertyName("lg_USER_ID")
    public String getUserFullName() {
        return userFullName;
    }

    public CommandeDTO setUserFullName(String userFullName) {
        this.userFullName = userFullName;
        return this;
    }

    @JSONPropertyName("str_GROSSISTE_LIBELLE")
    public String getLibelleGrossiste() {
        return libelleGrossiste;
    }

    public CommandeDTO setLibelleGrossiste(String libelleGrossiste) {
        this.libelleGrossiste = libelleGrossiste;
        return this;
    }

    @JSONPropertyName("str_GROSSISTE_TELEPHONE")
    public String getTelephone() {
        return telephone;
    }

    public CommandeDTO setTelephone(String telephone) {
        this.telephone = telephone;
        return this;
    }

    @JSONPropertyName("str_GROSSISTE_MOBILE")
    public String getMobile() {
        return mobile;
    }

    public CommandeDTO setMobile(String mobile) {
        this.mobile = mobile;
        return this;
    }

    @JSONPropertyName("str_GROSSISTE_URLPHARMAML")
    public String getUrlPharma() {
        return urlPharma;
    }

    public CommandeDTO setUrlPharma(String urlPharma) {
        this.urlPharma = urlPharma;
        return this;
    }

    @JSONPropertyName("str_GROSSISTE_URLEXTRANET")
    public String getUrlExtranet() {
        return urlExtranet;
    }

    public CommandeDTO setUrlExtranet(String urlExtranet) {
        this.urlExtranet = urlExtranet;
        return this;
    }

    @JSONPropertyName("str_STATUT")
    public String getStrSTATUT() {
        return strSTATUT;
    }

    public CommandeDTO setStrSTATUT(String strSTATUT) {
        this.strSTATUT = strSTATUT;
        return this;
    }

    @JSONPropertyName("dt_UPDATED")
    public String getDtUPDATED() {
        return dtUPDATED;
    }

    public CommandeDTO setDtUPDATED(String dtUPDATED) {
        this.dtUPDATED = dtUPDATED;
        return this;
    }

    @JSONPropertyName("dt_CREATED")
    public String getDtCREATED() {
        return dtCREATED;
    }

    public CommandeDTO setDtCREATED(String dtCREATED) {
        this.dtCREATED = dtCREATED;
        return this;
    }

    @JSONPropertyName("str_FAMILLE_ITEM")
    public String getDetails() {
        return details;
    }

    @JSONPropertyName("int_LINE")
    public int getNbreLigne() {
        return nbreLigne;
    }

    public CommandeDTO setNbreLigne(int nbreLigne) {
        this.nbreLigne = nbreLigne;
        return this;
    }

    @JSONPropertyName("int_NBRE_PRODUIT")
    public int getTotalQty() {
        return totalQty;
    }

    public CommandeDTO setTotalQty(int totalQty) {
        this.totalQty = totalQty;
        return this;
    }

    public CommandeDTO setDetails(String details) {
        this.details = details;
        return this;
    }

    public StatutTraitement getStatutTraitement() {
        return statutTraitement;
    }

    public void setStatutTraitement(StatutTraitement statutTraitement) {
        this.statutTraitement = statutTraitement;
    }

    public CommandeDTO() {
    }

    public CommandeDTO(TOrder order, String items, int montantAchat, int montantVente, int nbreLigne, int totalQty) {
        TGrossiste grossiste = order.getLgGROSSISTEID();
        TUser user = order.getLgUSERID();
        this.montantAchat = montantAchat;
        this.montantVente = montantVente;
        this.nbreLigne = nbreLigne;
        this.totalQty = totalQty;
        this.details = items;
        this.lgGROSSISTEID = grossiste.getLgGROSSISTEID();
        this.strSTATUT = order.getStrSTATUT();
        this.dtCREATED = DateCommonUtils.formatDate(order.getDtCREATED());
        this.dtUPDATED = DateCommonUtils.formatToHour(order.getDtCREATED());
        this.userFullName = user.getStrFIRSTNAME().charAt(0) + "." + user.getStrLASTNAME();
        this.strRefOrder = order.getStrREFORDER();
        this.numeroBl = order.getStrRefBlImport();
        this.lgORDERID = order.getLgORDERID();
        this.libelleGrossiste = grossiste.getStrLIBELLE();
        this.telephone = grossiste.getStrTELEPHONE();
        this.mobile = grossiste.getStrMOBILE();
        this.urlPharma = grossiste.getStrURLPHARMAML();
        this.urlExtranet = grossiste.getStrURLEXTRANET();

    }
}
