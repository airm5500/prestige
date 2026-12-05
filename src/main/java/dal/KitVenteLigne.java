package dal;

import java.io.Serializable;
import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.GeneratedValue;
import javax.persistence.GenerationType;
import javax.persistence.Id;
import javax.persistence.JoinColumn;
import javax.persistence.ManyToOne;
import javax.persistence.Table;

/**
 * Vente par kit : part d'un kit dans une ligne de vente. La vente garde une seule ligne par produit (cle
 * un_vente_produit) : la ligne porte la quantite totale du produit (kits et boites hors kit), et chaque kit y note sa
 * quantite (composant x nombre de kits) et le prix unitaire de la ligne (pose a la vente).
 */
@Entity
@Table(name = "kit_vente_ligne")
public class KitVenteLigne implements Serializable {

    private static final long serialVersionUID = 1L;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;
    @ManyToOne(optional = false)
    @JoinColumn(name = "kit_vente_id", nullable = false)
    private KitVente kitVente;
    @Column(name = "lg_PREENREGISTREMENT_DETAIL_ID", nullable = false, length = 40)
    private String detailId;
    @Column(name = "lg_FAMILLE_ID", nullable = false, length = 40)
    private String produitId;
    @Column(name = "quantite", nullable = false)
    private int quantite;
    @Column(name = "prix_unitaire", nullable = false)
    private int prixUnitaire;

    public Long getId() {
        return id;
    }

    public KitVente getKitVente() {
        return kitVente;
    }

    public void setKitVente(KitVente kitVente) {
        this.kitVente = kitVente;
    }

    public String getDetailId() {
        return detailId;
    }

    public void setDetailId(String detailId) {
        this.detailId = detailId;
    }

    public String getProduitId() {
        return produitId;
    }

    public void setProduitId(String produitId) {
        this.produitId = produitId;
    }

    public int getQuantite() {
        return quantite;
    }

    public void setQuantite(int quantite) {
        this.quantite = quantite;
    }

    public int getPrixUnitaire() {
        return prixUnitaire;
    }

    public void setPrixUnitaire(int prixUnitaire) {
        this.prixUnitaire = prixUnitaire;
    }
}
