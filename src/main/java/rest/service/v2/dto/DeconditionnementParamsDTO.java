package rest.service.v2.dto;

/**
 *
 * @author koben
 */
public class DeconditionnementParamsDTO {

    private String produitId;
    private int quantity;
    /**
     * Gestion des details, lot 5 (D4) : cle d'idempotence envoyee par l'ecran ; la meme cle ne deconditionne qu'une
     * fois. Facultative : sans elle, comportement d'avant (aucune trace d'operation).
     */
    private String cle;

    /** Ecran d'origine, trace dans l'operation : fiche (defaut) ou suggestion. Pose par le serveur. */
    private transient String source;

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }

    public String getCle() {
        return cle;
    }

    public void setCle(String cle) {
        this.cle = cle;
    }

    public String getProduitId() {
        return produitId;
    }

    public void setProduitId(String produitId) {
        this.produitId = produitId;
    }

    public int getQuantity() {
        return quantity;
    }

    public void setQuantity(int quantity) {
        this.quantity = quantity;
    }

}
