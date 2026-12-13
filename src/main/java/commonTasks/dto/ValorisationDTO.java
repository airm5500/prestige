/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package commonTasks.dto;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

/**
 *
 * @author DICI
 */
public class ValorisationDTO implements Serializable {

    private static final long serialVersionUID = 1L;
    String typeId, libelle, code;
    Integer montantPu = 0, montantFacture = 0, montantTarif = 0, montantPmd = 0;
    List<ValorisationDTO> datas = new ArrayList<>();
    ValorisationDTO tvas;
    /**
     * Faux lorsque la date demandee n'a fait l'objet d'aucun releve. Sans ce drapeau, une journee jamais relevee rend
     * les memes zeros qu'une officine reellement vide, et l'etat imprime se lit comme une mesure alors qu'il n'en est
     * pas une. Vrai par defaut : les etats a la date du jour sont calcules en direct.
     */
    boolean releveDisponible = true;
    /**
     * Vrai lorsque le calcul a echoue (erreur SQL, donnees incoherentes). L'etat n'a alors ni detail ni eclatement par
     * TVA : l'edition doit le dire clairement au lieu d'imprimer des zeros ou de tomber en erreur 500.
     */
    boolean calculEchoue;

    /** Etat vide marque en echec, rendu par le calcul quand il ne peut pas aboutir. */
    public static ValorisationDTO echec() {
        ValorisationDTO o = new ValorisationDTO();
        o.calculEchoue = true;
        return o;
    }

    public boolean isCalculEchoue() {
        return calculEchoue;
    }

    public void setCalculEchoue(boolean calculEchoue) {
        this.calculEchoue = calculEchoue;
    }

    /**
     * Vrai si l'etat peut etre imprime ou exporte : calcul abouti, eclatement par TVA present et abouti lui aussi.
     */
    public boolean isEditable() {
        return !calculEchoue && datas != null && tvas != null && !tvas.calculEchoue && tvas.datas != null;
    }

    public boolean isReleveDisponible() {
        return releveDisponible;
    }

    public void setReleveDisponible(boolean releveDisponible) {
        this.releveDisponible = releveDisponible;
    }

    public String getTypeId() {
        return typeId;
    }

    public ValorisationDTO getTvas() {
        return tvas;
    }

    public void setTvas(ValorisationDTO tvas) {
        this.tvas = tvas;
    }

    public void setTypeId(String typeId) {
        this.typeId = typeId;
    }

    public String getLibelle() {
        return libelle;
    }

    public void setLibelle(String libelle) {
        this.libelle = libelle;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public Integer getMontantPu() {
        return montantPu;
    }

    public void setMontantPu(Integer montantPu) {
        this.montantPu = montantPu;
    }

    public Integer getMontantFacture() {
        return montantFacture;
    }

    public void setMontantFacture(Integer montantFacture) {
        this.montantFacture = montantFacture;
    }

    public Integer getMontantTarif() {
        return montantTarif;
    }

    public void setMontantTarif(Integer montantTarif) {
        this.montantTarif = montantTarif;
    }

    public Integer getMontantPmd() {
        return montantPmd;
    }

    public void setMontantPmd(Integer montantPmd) {
        this.montantPmd = montantPmd;
    }

    public List<ValorisationDTO> getDatas() {
        return datas;
    }

    public void setDatas(List<ValorisationDTO> datas) {
        this.datas = datas;
    }

    @Override
    public String toString() {
        return "ValorisationDTO{" + "libelle=" + libelle + ", code=" + code + ", montantPu=" + montantPu
                + ", montantFacture=" + montantFacture + ", montantTarif=" + montantTarif + ", montantPmd=" + montantPmd
                + '}';
    }

}
