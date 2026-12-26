package rest.service.dto;

/**
 *
 * @author koben
 */
public class EtatControlBonEditDto {

    private String bonId;
    private String dateLivraison;
    private String grossisteId;
    private String referenceBon;
    private int tva;
    private int montantHt;
    /** Demande du 26/12 : l'ecran sait repondre au controle de la TVA ; faux = jamais controle. */
    private boolean controleTva;
    private String motifTva;

    public boolean isControleTva() {
        return controleTva;
    }

    public void setControleTva(boolean controleTva) {
        this.controleTva = controleTva;
    }

    public String getMotifTva() {
        return motifTva;
    }

    public void setMotifTva(String motifTva) {
        this.motifTva = motifTva;
    }

    public String getBonId() {
        return bonId;
    }

    public void setBonId(String bonId) {
        this.bonId = bonId;
    }

    public String getDateLivraison() {
        return dateLivraison;
    }

    public void setDateLivraison(String dateLivraison) {
        this.dateLivraison = dateLivraison;
    }

    public String getGrossisteId() {
        return grossisteId;
    }

    public void setGrossisteId(String grossisteId) {
        this.grossisteId = grossisteId;
    }

    public String getReferenceBon() {
        return referenceBon;
    }

    public void setReferenceBon(String referenceBon) {
        this.referenceBon = referenceBon;
    }

    public int getTva() {
        return tva;
    }

    public void setTva(int tva) {
        this.tva = tva;
    }

    public int getMontantHt() {
        return montantHt;
    }

    public void setMontantHt(int montantHt) {
        this.montantHt = montantHt;
    }

}
