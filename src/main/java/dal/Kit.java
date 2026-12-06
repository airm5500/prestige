package dal;

import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import javax.persistence.CascadeType;
import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.GeneratedValue;
import javax.persistence.GenerationType;
import javax.persistence.Id;
import javax.persistence.OneToMany;
import javax.persistence.OrderBy;
import javax.persistence.Table;

/**
 * Vente par kit (05/12/2026) : une version d'un kit, ensemble de produits vendus toujours ensemble sous un nom et un
 * code a scanner. Un kit deja vendu ne se modifie pas : la modification cree la version suivante (meme racine) et
 * archive celle-ci, qui reste lisible. Le kit n'a pas de stock propre.
 */
@Entity
@Table(name = "kit")
public class Kit implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String ACTIF = "ACTIF";
    public static final String INACTIF = "INACTIF";
    public static final String ARCHIVE = "ARCHIVE";
    /** Retour du 06/12/2026 : kit deja vendu supprime (droit P_KIT_MODIFIER) ; il ne se vend plus, reste lisible. */
    public static final String SUPPRIME = "SUPPRIME";
    public static final String ORIGINE_MAIN = "MAIN";
    public static final String ORIGINE_PAIRE = "PAIRE";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;
    @Column(name = "kit_racine_id")
    private Long kitRacineId;
    @Column(name = "version", nullable = false)
    private int version = 1;
    @Column(name = "code", nullable = false, length = 40)
    private String code;
    @Column(name = "code_actif", length = 40)
    private String codeActif;
    @Column(name = "libelle", nullable = false, length = 150)
    private String libelle;
    @Column(name = "statut", nullable = false, length = 10)
    private String statut = ACTIF;
    @Column(name = "origine", nullable = false, length = 10)
    private String origine = ORIGINE_MAIN;
    @Column(name = "motif", length = 250)
    private String motif;
    @Column(name = "cree_par", length = 40)
    private String creePar;
    @Column(name = "cree_le", nullable = false)
    private LocalDateTime creeLe = LocalDateTime.now();
    @Column(name = "modifie_par", length = 40)
    private String modifiePar;
    @Column(name = "modifie_le")
    private LocalDateTime modifieLe;
    @OneToMany(mappedBy = "kit", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("rang ASC")
    private List<KitComposant> composants = new ArrayList<>();

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getKitRacineId() {
        return kitRacineId;
    }

    public void setKitRacineId(Long kitRacineId) {
        this.kitRacineId = kitRacineId;
    }

    public int getVersion() {
        return version;
    }

    public void setVersion(int version) {
        this.version = version;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getCodeActif() {
        return codeActif;
    }

    public void setCodeActif(String codeActif) {
        this.codeActif = codeActif;
    }

    public String getLibelle() {
        return libelle;
    }

    public void setLibelle(String libelle) {
        this.libelle = libelle;
    }

    public String getStatut() {
        return statut;
    }

    /** Le code reste reserve tant que la version n'est pas archivee (index unique sur code_actif). */
    public void setStatut(String statut) {
        this.statut = statut;
        this.codeActif = ARCHIVE.equals(statut) || SUPPRIME.equals(statut) ? null : code;
    }

    public String getOrigine() {
        return origine;
    }

    public void setOrigine(String origine) {
        this.origine = origine;
    }

    public String getMotif() {
        return motif;
    }

    public void setMotif(String motif) {
        this.motif = motif;
    }

    public String getCreePar() {
        return creePar;
    }

    public void setCreePar(String creePar) {
        this.creePar = creePar;
    }

    public LocalDateTime getCreeLe() {
        return creeLe;
    }

    public void setCreeLe(LocalDateTime creeLe) {
        this.creeLe = creeLe;
    }

    public String getModifiePar() {
        return modifiePar;
    }

    public void setModifiePar(String modifiePar) {
        this.modifiePar = modifiePar;
    }

    public LocalDateTime getModifieLe() {
        return modifieLe;
    }

    public void setModifieLe(LocalDateTime modifieLe) {
        this.modifieLe = modifieLe;
    }

    public List<KitComposant> getComposants() {
        return composants;
    }

    public void setComposants(List<KitComposant> composants) {
        this.composants = composants;
    }

    /** Lignee du kit : la v1 et ses versions suivantes partagent cette racine. */
    public long racine() {
        return kitRacineId != null ? kitRacineId : id;
    }
}
