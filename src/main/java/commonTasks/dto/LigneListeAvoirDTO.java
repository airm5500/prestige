package commonTasks.dto;

/** Suite du plan du 27/12, point 2 : un produit en avoir et sa vente (etat rp_liste_avoirs_2). */
public class LigneListeAvoirDTO {

    private final String venteId;
    private final String reference;
    private final Integer montant;
    private final String date;
    private final String heure;
    private final String typeVente;
    private final String caissier;
    private final String vendeur;
    private final String client;
    private final String cip;
    private final String produit;
    private final Integer prixUnitaire;
    private final Integer servie;
    private final Integer avoir;

    public LigneListeAvoirDTO(String venteId, String reference, Integer montant, String date, String heure,
            String typeVente, String caissier, String vendeur, String client, String cip, String produit,
            Integer prixUnitaire, Integer servie, Integer avoir) {
        this.venteId = venteId;
        this.reference = reference;
        this.montant = montant;
        this.date = date;
        this.heure = heure;
        this.typeVente = typeVente;
        this.caissier = caissier;
        this.vendeur = vendeur;
        this.client = client;
        this.cip = cip;
        this.produit = produit;
        this.prixUnitaire = prixUnitaire;
        this.servie = servie;
        this.avoir = avoir;
    }

    public String getVenteId() {
        return venteId;
    }

    public String getReference() {
        return reference;
    }

    public Integer getMontant() {
        return montant;
    }

    public String getDate() {
        return date;
    }

    public String getHeure() {
        return heure;
    }

    public String getTypeVente() {
        return typeVente;
    }

    public String getCaissier() {
        return caissier;
    }

    public String getVendeur() {
        return vendeur;
    }

    /** Nom et numero du client a prevenir ; vide si la vente n'a pas de client. */
    public String getClient() {
        return client;
    }

    public String getCip() {
        return cip;
    }

    public String getProduit() {
        return produit;
    }

    public Integer getPrixUnitaire() {
        return prixUnitaire;
    }

    public Integer getServie() {
        return servie;
    }

    public Integer getAvoir() {
        return avoir;
    }
}
