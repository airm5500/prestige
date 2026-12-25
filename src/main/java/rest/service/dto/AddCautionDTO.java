package rest.service.dto;

/**
 *
 * @author koben
 */
public class AddCautionDTO {

    private String idCaution;
    private String tiersPayantId;
    private int montant;
    /* absent (anciens postes, mobile) : une nouvelle caution est deductible, une caution existante garde son type */
    private Boolean deductible;

    public Boolean getDeductible() {
        return deductible;
    }

    public void setDeductible(Boolean deductible) {
        this.deductible = deductible;
    }

    public String getIdCaution() {
        return idCaution;
    }

    public void setIdCaution(String idCaution) {
        this.idCaution = idCaution;
    }

    public String getTiersPayantId() {
        return tiersPayantId;
    }

    public void setTiersPayantId(String tiersPayantId) {
        this.tiersPayantId = tiersPayantId;
    }

    public int getMontant() {
        return montant;
    }

    public void setMontant(int montant) {
        this.montant = montant;
    }

}
