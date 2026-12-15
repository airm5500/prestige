/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package commonTasks.dto;

import dal.TAjustement;
import dal.TAjustementDetail;
import dal.TUser;
import dal.MotifAjustement;
import java.io.Serializable;
import java.text.SimpleDateFormat;
import java.util.List;
import util.DateConverter;

/**
 *
 * @author DICI
 */
public class AjustementDTO implements Serializable {
    private static final long serialVersionUID = 1L;
    private final SimpleDateFormat dateFormat = new SimpleDateFormat("dd/MM/yyyy");
    private final SimpleDateFormat heureFormat = new SimpleDateFormat("HH:mm");
    private String lgUSERID, userFullName, details = " ", lgAJUSTEMENTID, description, commentaire;
    private String dtUPDATED, heure;
    private boolean beCancel = false;
    /** Plan du 08/12, point 10 : ajustement annule (mouvement inverse), et par qui, quand, pourquoi. */
    private boolean annule;
    private String annuleLe, annulePar, motifAnnulation;
    /** Plan du 08/12, point 10 : cet ajustement est l'annulation de l'ajustement origineId. */
    private String origineId;
    /** Zone ajustee : RAYON ou RESERVE. */
    private String zone;
    /** Plan du 14/12, point 2 : AJUSTEMENT ou MAJ_RAPIDE. */
    private String type;
    /**
     * Valorisation de l'ECART, au prix d'achat puis au prix de vente.
     *
     * <p>
     * C'est bien la quantite ajustee qui est valorisee, et non le stock final : un ajustement represente une
     * correction. La valeur est donc negative quand l'ajustement retire du stock.
     */
    private long valeurAchat;
    private long valeurVente;

    public String getType() {
        return type;
    }

    public String getZone() {
        return zone;
    }

    public void setZone(String zone) {
        this.zone = zone;
    }

    public long getValeurAchat() {
        return valeurAchat;
    }

    public void setValeurAchat(long valeurAchat) {
        this.valeurAchat = valeurAchat;
    }

    public long getValeurVente() {
        return valeurVente;
    }

    public void setValeurVente(long valeurVente) {
        this.valeurVente = valeurVente;
    }

    public String getLgUSERID() {
        return lgUSERID;
    }

    public void setLgUSERID(String lgUSERID) {
        this.lgUSERID = lgUSERID;
    }

    public String getUserFullName() {
        return userFullName;
    }

    public void setUserFullName(String userFullName) {
        this.userFullName = userFullName;
    }

    public String getDetails() {
        return details;
    }

    public void setDetails(String details) {
        this.details = details;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getCommentaire() {
        return commentaire;
    }

    public void setCommentaire(String commentaire) {
        this.commentaire = commentaire;
    }

    public String getDtUPDATED() {
        return dtUPDATED;
    }

    public void setDtUPDATED(String dtUPDATED) {
        this.dtUPDATED = dtUPDATED;
    }

    public String getHeure() {
        return heure;
    }

    public void setHeure(String heure) {
        this.heure = heure;
    }

    public boolean isBeCancel() {
        return beCancel;
    }

    public void setBeCancel(boolean beCancel) {
        this.beCancel = beCancel;
    }

    public String getLgAJUSTEMENTID() {
        return lgAJUSTEMENTID;
    }

    public void setLgAJUSTEMENTID(String lgAJUSTEMENTID) {
        this.lgAJUSTEMENTID = lgAJUSTEMENTID;
    }

    public AjustementDTO(TAjustement ajustement, List<TAjustementDetail> tpds, boolean becancel) {
        TUser tUser = ajustement.getLgUSERID();
        this.lgUSERID = tUser.getLgUSERID();
        this.userFullName = tUser.getStrFIRSTNAME() + " " + tUser.getStrLASTNAME();
        this.description = ajustement.getStrNAME();
        this.commentaire = ajustement.getStrCOMMENTAIRE();
        this.dtUPDATED = dateFormat.format(ajustement.getDtUPDATED());
        this.heure = heureFormat.format(ajustement.getDtUPDATED());
        this.lgAJUSTEMENTID = ajustement.getLgAJUSTEMENTID();
        this.zone = ajustement.getStrZONE() == null ? "RAYON" : ajustement.getStrZONE();
        this.type = ajustement.getStrTYPE();

        tpds.forEach((tpd) -> {
            MotifAjustement motif = tpd.getTypeAjustement();
            String typeLibelle = "";
            if (motif != null) {
                typeLibelle = motif.getLibelle();
            }

            this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                    + "</span><span style='display:inline-block;width: 25%;'>" + tpd.getLgFAMILLEID().getStrNAME()
                    + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntNUMBER()
                    + ")</span><span style='display:inline-block;width: 15%;'>"
                    + DateConverter.amountFormat(tpd.getLgFAMILLEID().getIntPAF(), '.') + " F CFA "
                    + "</span><span style='display:inline-block;width: 15%;'>" + typeLibelle + "</span></b><br> "
                    + this.details;

            // Valorisation de l'ecart : quantite ajustee multipliee par le prix. Les lignes
            // negatives diminuent donc le total, ce qui est le comportement attendu d'une
            // correction de stock.
            int qte = tpd.getIntNUMBER() == null ? 0 : tpd.getIntNUMBER();
            Integer paf = tpd.getLgFAMILLEID().getIntPAF();
            Integer pv = tpd.getLgFAMILLEID().getIntPRICE();
            this.valeurAchat += (long) qte * (paf == null ? 0 : paf);
            this.valeurVente += (long) qte * (pv == null ? 0 : pv);
        });
    }

    public AjustementDTO() {
    }

    public boolean isAnnule() {
        return annule;
    }

    public void setAnnule(boolean annule) {
        this.annule = annule;
    }

    public String getAnnuleLe() {
        return annuleLe;
    }

    public void setAnnuleLe(String annuleLe) {
        this.annuleLe = annuleLe;
    }

    public String getAnnulePar() {
        return annulePar;
    }

    public void setAnnulePar(String annulePar) {
        this.annulePar = annulePar;
    }

    public String getMotifAnnulation() {
        return motifAnnulation;
    }

    public void setMotifAnnulation(String motifAnnulation) {
        this.motifAnnulation = motifAnnulation;
    }

    public String getOrigineId() {
        return origineId;
    }

    public void setOrigineId(String origineId) {
        this.origineId = origineId;
    }

    public boolean isEstAnnulation() {
        return origineId != null;
    }
}
