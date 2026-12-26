package rest.service.tva;

/**
 * Ligne de la presentation « Par taux » du recap TVA annuel : la meme liste alimente l'ecran et le PDF.
 */
public class LigneTaux implements java.io.Serializable {

    private static final long serialVersionUID = 1L;

    public static final String MOIS = "MOIS";
    public static final String TAUX = "TAUX";
    public static final String SOUS_TOTAL = "SOUS_TOTAL";
    public static final String TOTAL_TAUX = "TOTAL_TAUX";
    public static final String TOTAL = "TOTAL";

    private final String type;
    private final int mois;
    private final String libelle;
    private final Integer taux;
    private final Long montantHt;
    private final Long montantTva;
    private final Long montantTtc;

    LigneTaux(String type, int mois, String libelle, Integer taux, Long montantHt, Long montantTva, Long montantTtc) {
        this.type = type;
        this.mois = mois;
        this.libelle = libelle;
        this.taux = taux;
        this.montantHt = montantHt;
        this.montantTva = montantTva;
        this.montantTtc = montantTtc;
    }

    public String getType() {
        return type;
    }

    /** 1 a 12 ; 0 pour les totaux de l'annee. */
    public int getMois() {
        return mois;
    }

    public String getLibelle() {
        return libelle;
    }

    public Integer getTaux() {
        return taux;
    }

    public Long getMontantHt() {
        return montantHt;
    }

    public Long getMontantTva() {
        return montantTva;
    }

    public Long getMontantTtc() {
        return montantTtc;
    }
}
