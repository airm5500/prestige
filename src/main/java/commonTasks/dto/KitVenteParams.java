package commonTasks.dto;

/**
 * Vente par kit : ajout d'un kit a la vente. Meme corps que l'ajout d'un produit (type de vente, client, tiers payants,
 * vendeur, vente en cours ou non), plus le code du kit et le nombre de kits.
 */
public class KitVenteParams extends SalesParams {

    private static final long serialVersionUID = 1L;

    private String kitCode;
    private int nombre = 1;

    public String getKitCode() {
        return kitCode;
    }

    public void setKitCode(String kitCode) {
        this.kitCode = kitCode;
    }

    public int getNombre() {
        return nombre;
    }

    public void setNombre(int nombre) {
        this.nombre = nombre;
    }
}
