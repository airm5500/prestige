package dal;

import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.UUID;
import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.Id;
import javax.persistence.JoinColumn;
import javax.persistence.ManyToOne;
import javax.persistence.Table;

/**
 * Vente par kit : un kit dans une vente. Garde la version vendue, le nombre de kits, le montant (somme de ses lignes)
 * et qui a fait quoi et quand : ajout, vente (cloture), annulation ou remplacement (modification de la vente).
 */
@Entity
@Table(name = "kit_vente")
public class KitVente implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String EN_COURS = "EN_COURS";
    public static final String VENDU = "VENDU";
    public static final String ANNULE = "ANNULE";
    /** la vente a ete modifiee : ce kit est repris par la copie (kit_vente_origine_id de la copie). */
    public static final String REMPLACE = "REMPLACE";

    @Id
    @Column(name = "id", nullable = false, length = 40)
    private String id = UUID.randomUUID().toString();
    @Column(name = "lg_PREENREGISTREMENT_ID", nullable = false, length = 40)
    private String venteId;
    @ManyToOne(optional = false)
    @JoinColumn(name = "kit_id", nullable = false)
    private Kit kit;
    @Column(name = "nombre", nullable = false)
    private int nombre;
    @Column(name = "montant", nullable = false)
    private int montant;
    @Column(name = "statut", nullable = false, length = 10)
    private String statut = EN_COURS;
    @Column(name = "ajoute_par", length = 40)
    private String ajoutePar;
    @Column(name = "ajoute_le", nullable = false)
    private LocalDateTime ajouteLe = LocalDateTime.now();
    @Column(name = "modifie_le")
    private LocalDateTime modifieLe;
    @Column(name = "vendu_par", length = 40)
    private String venduPar;
    @Column(name = "vendu_le")
    private LocalDateTime venduLe;
    @Column(name = "annule_par", length = 40)
    private String annulePar;
    @Column(name = "annule_le")
    private LocalDateTime annuleLe;
    @Column(name = "vente_annulation_id", length = 40)
    private String venteAnnulationId;
    @Column(name = "kit_vente_origine_id", length = 40)
    private String kitVenteOrigineId;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getVenteId() {
        return venteId;
    }

    public void setVenteId(String venteId) {
        this.venteId = venteId;
    }

    public Kit getKit() {
        return kit;
    }

    public void setKit(Kit kit) {
        this.kit = kit;
    }

    public int getNombre() {
        return nombre;
    }

    public void setNombre(int nombre) {
        this.nombre = nombre;
    }

    public int getMontant() {
        return montant;
    }

    public void setMontant(int montant) {
        this.montant = montant;
    }

    public String getStatut() {
        return statut;
    }

    public void setStatut(String statut) {
        this.statut = statut;
    }

    public String getAjoutePar() {
        return ajoutePar;
    }

    public void setAjoutePar(String ajoutePar) {
        this.ajoutePar = ajoutePar;
    }

    public LocalDateTime getAjouteLe() {
        return ajouteLe;
    }

    public void setAjouteLe(LocalDateTime ajouteLe) {
        this.ajouteLe = ajouteLe;
    }

    public LocalDateTime getModifieLe() {
        return modifieLe;
    }

    public void setModifieLe(LocalDateTime modifieLe) {
        this.modifieLe = modifieLe;
    }

    public String getVenduPar() {
        return venduPar;
    }

    public void setVenduPar(String venduPar) {
        this.venduPar = venduPar;
    }

    public LocalDateTime getVenduLe() {
        return venduLe;
    }

    public void setVenduLe(LocalDateTime venduLe) {
        this.venduLe = venduLe;
    }

    public String getAnnulePar() {
        return annulePar;
    }

    public void setAnnulePar(String annulePar) {
        this.annulePar = annulePar;
    }

    public LocalDateTime getAnnuleLe() {
        return annuleLe;
    }

    public void setAnnuleLe(LocalDateTime annuleLe) {
        this.annuleLe = annuleLe;
    }

    public String getVenteAnnulationId() {
        return venteAnnulationId;
    }

    public void setVenteAnnulationId(String venteAnnulationId) {
        this.venteAnnulationId = venteAnnulationId;
    }

    public String getKitVenteOrigineId() {
        return kitVenteOrigineId;
    }

    public void setKitVenteOrigineId(String kitVenteOrigineId) {
        this.kitVenteOrigineId = kitVenteOrigineId;
    }
}
