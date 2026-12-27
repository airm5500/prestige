package commonTasks.dto;

/** Suite du plan du 27/12, point 10 : une ligne de l'aperçu du ticket Z (etat rp_ticketz_apercu). */
public class LigneTicketZDTO {

    private final String operateur;
    private final String libelle;
    private final String montant;
    private final Boolean total;

    public LigneTicketZDTO(String operateur, String libelle, String montant, boolean total) {
        this.operateur = operateur;
        this.libelle = libelle;
        this.montant = montant;
        this.total = total;
    }

    public String getOperateur() {
        return operateur;
    }

    public String getLibelle() {
        return libelle;
    }

    public String getMontant() {
        return montant;
    }

    public Boolean getTotal() {
        return total;
    }
}
